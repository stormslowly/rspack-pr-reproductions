type State = subscriptions::SubscriptionState;

async fn update(state: &State, files: Diff, contexts: Diff, missing: Diff) {
    state.reset();
    state.update_with_start_time(files, contexts, missing, SystemTime::now(), true).await.unwrap();
}

fn manager(state: &State) -> &watcher_manager::WatcherManager { &state.manager }
