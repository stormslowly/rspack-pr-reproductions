async fn register(
    state: &subscriptions::SubscriptionState,
    p: &InternedPath,
    start: SystemTime,
    optional: bool,
) -> bool {
    let (files, missing) = additions(p, optional);
    let delta = state
        .update_with_start_time(
            (files, vec![]),
            Default::default(),
            (missing, vec![]),
            start,
            true,
        )
        .await
        .unwrap();
    let attached = delta.attach_events.iter().any(|(path, _)| path == p);
    let scanned = scan::scan_directory_tree(&state.manager, delta.dirs_to_scan, true, None).await;
    attached || scanned.iter().any(|e| &e.path == p)
}
async fn trial(later: bool, optional: bool) -> bool {
    let f = Fixture::new(optional);
    let state = subscriptions::SubscriptionState::default();
    if later {
        register(&state, &f.keep, SystemTime::now(), false).await;
        state.reset();
    }
    let start = f.build_and_edit(optional).await;
    register(&state, &f.input, start, optional).await
}
