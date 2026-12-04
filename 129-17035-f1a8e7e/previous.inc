async fn saved_update(
    state: &subscriptions::SubscriptionState,
    target: &InternedPath,
    since: SystemTime,
    optional: bool,
) -> bool {
    let (files, missing) = additions(target, optional);
    let delta = state
        .update_with_start_time(
            (files, vec![]),
            Default::default(),
            (missing, vec![]),
            since,
            true,
        )
        .await
        .unwrap();
    let events = scan::scan_added_targets(
        &state.manager,
        delta.added_files,
        delta.added_missing,
        since,
    )
    .await;
    events.iter().any(|event| &event.path == target)
}
async fn trial(later: bool, optional: bool) -> bool {
    let fixture = Fixture::new(optional);
    let state = subscriptions::SubscriptionState::default();
    if later {
        saved_update(&state, &fixture.keep, SystemTime::now(), false).await;
        state.reset();
    }
    let since = fixture.build_and_edit(optional).await;
    saved_update(&state, &fixture.input, since, optional).await
}
