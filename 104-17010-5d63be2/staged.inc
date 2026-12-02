type State = subscriptions::SubscriptionState;
async fn register(state: &State, path: &InternedPath) {
  state.update_with_start_time(
    Default::default(), (vec![path.clone()], vec![]), Default::default(), SystemTime::now(), true
  ).await.unwrap();
}
