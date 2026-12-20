async fn run_graph(f: Fixture) {
    use graph::{WatcherEngine, WeakEngineTx, event_source::native::NativeEventSource};
    let (tx, mut rx) = mpsc::unbounded_channel();
    let (output, mut results) = mpsc::unbounded_channel();
    let (os, mut pending) = mpsc::unbounded_channel();
    let source = NativeEventSource::new(Arc::new(move |event| {
        os.send(event).unwrap();
    }));
    let mut engine = WatcherEngine::new(
        f.matcher(),
        false,
        Box::new(source),
        WeakEngineTx::new(&tx),
        output,
    );
    let mut out = Output::default();
    for (files, dirs, missing) in f.batches() {
        let (done, mut complete) = oneshot::channel();
        engine.start_watch_batch(files, dirs, missing, f.start, done);
        pump(&mut engine, &mut rx, Some(&mut complete)).await;
        while let Ok(events) = results.try_recv() {
            if !f.live() {
                out.record(&f, events);
            }
        }
    }
    if f.live() {
        let id = engine.dir_by_path[&f.target];
        assert!(engine.dirs[id].exists);
        assert!(
            !engine
                .dir_by_path
                .contains_key(&InternedPath::from(f.target.parent().unwrap()))
        );
        std::fs::remove_dir(f.target.as_path()).unwrap();
        let notification = tokio::time::timeout(std::time::Duration::from_secs(3), pending.recv())
            .await
            .unwrap()
            .unwrap();
        assert!(
            matches!(notification, graph::event_source::OsEvent::Entry {
            dir_id, filename: None, kind: FsEventKind::Remove, ..
        } if dir_id == id),
            "{notification:?}"
        );
        // A notification with no filename requests a rescan of the watched directory.
        engine.schedule_scan(id, scan::ScanMode::Incremental);
        pump(&mut engine, &mut rx, None).await;
        assert!(!engine.dirs[id].exists);
        while let Ok(events) = results.try_recv() {
            out.record(&f, events);
        }
    }
    out.report(
        &f,
        "graph",
        graph::time_info::collect_time_info_draft(&engine).finalize(),
    );
    engine.event_source.close();
}

async fn pump(
    engine: &mut graph::WatcherEngine,
    rx: &mut mpsc::UnboundedReceiver<graph::EngineMsg>,
    mut done: Option<&mut oneshot::Receiver<()>>,
) {
    use graph::{EngineMsg, ScanOutcome};
    let mut completed = done.is_none();
    loop {
        engine.event_source.flush_plan().unwrap();
        engine.flush_waiting_watch_dones();
        completed |= done.as_mut().is_some_and(|d| d.try_recv().is_ok());
        if completed && !engine.dirs.values().any(|node| node.scan.is_scanning()) {
            break;
        }
        match rx.recv().await.unwrap() {
            EngineMsg::WatchItemReady { batch_id, item } => {
                engine.on_watch_item_ready(batch_id, item)
            }
            EngineMsg::WatchBatchDone {
                batch_id,
                ignored_demote_paths,
                done,
            } => engine.on_watch_batch_done(batch_id, ignored_demote_paths, done),
            EngineMsg::ScanCompleted(s) => {
                let mut events = vec![];
                let mut effects = vec![];
                let dw = &mut engine.dirs[s.dir_id];
                assert!(dw.scan.matches_id(s.scan_id));
                match s.outcome {
                    ScanOutcome::Entries { dir_mtime, entries } => {
                        dw.apply_scan_entries(
                            s.mode,
                            dir_mtime,
                            entries,
                            false,
                            &mut events,
                            &mut effects,
                        );
                    }
                    ScanOutcome::Unreadable { gone } => {
                        assert!(gone);
                        dw.on_scan_unreadable(s.mode, gone, &mut events, &mut effects);
                    }
                    ScanOutcome::Aborted => panic!("scan failed"),
                }
                assert!(dw.scan.finish(s.scan_id, true).is_none());
                engine.scan_scheduler.on_finished();
                engine.event_source.on_scan_finished(s.dir_id);
                engine.dispatch_queue.extend(events);
                engine.apply_effects(effects);
                let batch = engine.drain_dispatch();
                engine.emit_resolved_if_any(batch);
            }
            _ => panic!("unexpected message"),
        }
    }
}
