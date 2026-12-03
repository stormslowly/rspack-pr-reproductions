#[tokio::main(flavor = "current_thread")]
async fn main() {
    let f = fixture();
    let (g, ignored) = gate(f.marker.clone());
    let manager = Arc::new(watcher_manager::WatcherManager::new(
        Arc::new(ignored::IgnoredMatcher::new(ignored)),
        false,
    ));
    let state = subscriptions::SubscriptionState::new(Arc::clone(&manager));
    let start = SystemTime::now();
    let delta = state
        .update_with_start_time(
            (vec![f.switch.clone()], vec![]),
            (vec![f.root.clone()], vec![]),
            Default::default(),
            start,
            true,
        )
        .await
        .unwrap();
    let _ =
        scan::scan_directory_tree(&manager, delta.added_directories, true, false, None, None).await;
    fs::rename(&f.ready, f.root.as_path()).unwrap();
    let root = f.root.clone();
    let m = Arc::clone(&manager);
    let scan = tokio::spawn(async move {
        scan::scan_directory_tree(&m, vec![root], false, true, None, None).await
    });
    tokio::time::timeout(Duration::from_secs(4), g.entered.notified())
        .await
        .expect("recovery scan");
    fs::write(f.file.as_path(), "generated").unwrap();
    state.reset();
    let d = state
        .update_with_start_time(
            (vec![f.file.clone()], vec![]),
            Default::default(),
            Default::default(),
            start,
            true,
        )
        .await
        .unwrap();
    let _ = scan::scan_added_targets(&manager, d.added_files, d.added_missing, start).await;
    g.release.notify_one();
    let out = scan.await.unwrap();
    assert!(f.file.is_file());
    let count = out
        .iter()
        .filter(|e| e.path == f.file && e.kind == FsEventKind::Remove)
        .count();
    tokio::time::sleep(Duration::from_millis(60)).await;
    fs::write(f.file.as_path(), "real edit").unwrap();
    let out = scan::scan_directory(&manager, &f.root, false, true, None, &[]).await;
    assert!(
        out.events
            .iter()
            .any(|e| e.path == f.file && e.kind != FsEventKind::Remove)
    );
    fs::remove_file(f.file.as_path()).unwrap();
    let out = scan::scan_directory(&manager, &f.root, false, true, None, &[]).await;
    assert!(
        out.events
            .iter()
            .any(|e| e.path == f.file && e.kind == FsEventKind::Remove)
    );
    println!(
        r#"{{"falseRemoves":{},"realEdit":true,"realDelete":true}}"#,
        count
    );
}
