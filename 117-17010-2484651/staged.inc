type State = subscriptions::SubscriptionState;
async fn register(state: &State, link: &InternedPath) {
    state.update_with_start_time(Default::default(), (vec![link.clone()], vec![]), Default::default(), SystemTime::now(), true).await.unwrap();
}
fn delete(state: &State, link: &InternedPath) {
    let parent = directory_watcher::DirectoryWatcher::owner(link).unwrap();
    state.manager.update_watcher(&parent, |dw| { dw.set_missing(link, false); });
    state.manager.handle_directory_removed(link);
}
