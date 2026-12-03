async fn trial(alternate: bool) -> usize {
    let f = inputs(alternate);
    let start = SystemTime::now();
    let state = subscriptions::SubscriptionState::default();
    let added = state
        .update_with_start_time(
            (vec![f.requested.clone(), f.marker.clone()], vec![]),
            (vec![f.root.clone()], vec![]),
            Default::default(),
            start,
            true,
        )
        .await
        .unwrap();
    let ms = rspack_util::time::system_time_to_millis(start);
    let mut events = scan::scan_directory_tree(
        &state.manager,
        added.added_directories,
        true,
        false,
        Some(ms),
        None,
    )
    .await;
    events.extend(
        scan::scan_added_targets(
            &state.manager,
            added.added_files,
            added.added_missing,
            start,
        )
        .await,
    );
    let stale: Vec<_> = events.iter().filter(|ev| ev.path == f.requested).collect();
    assert!(stale.iter().all(|ev| ev.kind == FsEventKind::Remove));
    assert!(f.requested.is_file());
    fs::write(f.marker.as_path(), "new control").unwrap();
    let control = scan::scan_directory(&state.manager, &f.root, false, true, Some(ms), &[]).await;
    assert!(control.events.iter().any(|e| e.path == f.marker));
    stale.len()
}
