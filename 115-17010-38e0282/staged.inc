async fn register_context_and_snapshot(w: &FsWatcher, path: &InternedPath, context: &InternedPath) -> (TimeInfoEntries, TimeInfoEntries) {
    let state = subscriptions::SubscriptionState::new(Arc::clone(&w.path_manager.watchers));
    // Keep the scanner's actual directory observation when registering the new context.
    state.update_with_start_time(Default::default(), (vec![context.clone()], vec![]),
        (vec![path.clone()], vec![]), SystemTime::now(), true).await.unwrap();
    state.collect_time_info_entries()
}
