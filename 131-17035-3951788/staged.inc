async fn trial(cached: bool, link: bool) -> bool {
    let f = Inputs::new(link);
    let state = subscriptions::SubscriptionState::new(Arc::new(
        watcher_manager::WatcherManager::new(Arc::new(ignored::IgnoredMatcher::default()), true),
    ));
    if cached {
        let added = state
            .update_with_start_time(
                (vec![f.keep.clone()], vec![]),
                Default::default(),
                Default::default(),
                SystemTime::now(),
                false,
            )
            .await
            .unwrap();
        scan::scan_directory_tree(&state.manager, added.dirs_to_scan, true, None).await;
        if link {
            let dw = state
                .manager
                .get(&InternedPath::from(f.input.parent().unwrap()))
                .unwrap();
            assert_eq!(
                dw.files
                    .get(&f.input)
                    .and_then(|rec| rec.time)
                    .unwrap()
                    .mtime,
                fs::symlink_metadata(f.input.as_path())
                    .unwrap()
                    .modified()
                    .unwrap()
            );
        }
        state.reset();
    }
    let start = f.edit_during_build().await;
    let delta = state
        .update_with_start_time(
            (vec![f.input.clone()], vec![]),
            Default::default(),
            Default::default(),
            start,
            false,
        )
        .await
        .unwrap();
    let notified = delta.attach_events.iter().any(|(p, _)| p == &f.input);
    if cached && link {
        assert!(delta.dirs_to_scan.is_empty());
        let owner = InternedPath::from(f.input.parent().unwrap());
        let dw = state.manager.get(&owner).unwrap();
        let time = dw.files.get(&f.input).and_then(|r| r.time).unwrap();
        assert_eq!(
            time.mtime,
            fs::symlink_metadata(f.input.as_path())
                .unwrap()
                .modified()
                .unwrap()
        );
        assert!(time.mtime < start);
    }
    let events = scan::scan_directory_tree(&state.manager, delta.dirs_to_scan, true, None).await;
    notified || events.iter().any(|e| e.path == f.input)
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let fresh = trial(false, true).await;
    let cached = trial(true, true).await;
    println!(r#"{{"freshLink":{fresh},"cachedLink":{cached}}}"#);
}
