type State = subscriptions::SubscriptionState;
fn manager(state: &State) -> &watcher_manager::WatcherManager { &state.manager }

async fn update(state: &State, files: Diff, missing: Diff) {
  state.reset();
  state.update_with_start_time(files, Default::default(), missing, SystemTime::now(), true).await.unwrap();
}
