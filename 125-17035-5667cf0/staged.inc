#[tokio::main(flavor = "current_thread")]
async fn main() {
    let f = fixture();
    let state = subscriptions::SubscriptionState::default();
    let first = state.update_with_start_time((vec![f.file.clone()], vec![]), Default::default(), Default::default(), f.first_start, true).await.unwrap();
    let initial = scan::scan_added_targets(&state.manager, first.added_files, first.added_missing, f.first_start).await;
    assert!(initial.iter().any(|e| e.path == f.file));
    state.reset();
    let second = state.update_with_start_time(Default::default(), (vec![f.dir.clone()], vec![]), Default::default(), f.second_start, true).await.unwrap();
    assert!(second.added_files.is_empty());
    let start = rspack_util::time::system_time_to_millis(f.second_start);
    let events = scan::scan_directory_tree(&state.manager, second.added_directories, true, false, Some(start), None).await;
    let stale = events.iter().filter(|e| e.path == f.file).count();
    fs::write(f.file.as_path(), "real edit").unwrap();
    let control = scan::scan_directory(&state.manager, &f.dir, false, true, Some(start), &[]).await;
    assert!(control.events.iter().any(|e| e.path == f.file));
    println!(r#"{{"staleEvents":{},"realEdit":true}}"#, stale);
}
