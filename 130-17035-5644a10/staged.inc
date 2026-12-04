async fn probe(optional: bool) -> bool {
    let f = Fixture::new(optional);
    let dir = InternedPath::from(f.keep.parent().unwrap());
    let state = subscriptions::SubscriptionState::default();
    let initial = state
        .update_with_start_time(
            (vec![f.keep.clone()], vec![]),
            (vec![dir.clone()], vec![]),
            Default::default(),
            SystemTime::now(),
            false,
        )
        .await
        .unwrap();
    scan::scan_directory_tree(&state.manager, initial.dirs_to_scan, true, None).await;
    state.reset();
    state
        .update_with_start_time(
            Default::default(),
            (vec![], vec![dir.clone()]),
            Default::default(),
            SystemTime::now(),
            false,
        )
        .await
        .unwrap();
    {
        let dw = state
            .manager
            .get(&dir)
            .expect("keep.txt retains this watcher");
        assert!(dw.has_file_sub(&f.keep));
        assert!(dw.siblings_cleared);
        assert!(!dw.nested_watching);
        assert!(!dw.files.contains_key(&f.input));
    }
    tokio::time::sleep(Duration::from_millis(120)).await;
    let start = f.build_and_edit(optional).await;
    assert!(
        state.manager.get(&dir).unwrap().initial_scan_finished
            < rspack_util::time::system_time_to_millis(start)
    );
    state.reset();
    let (files, missing) = additions(&f.input, optional);
    let delta = state
        .update_with_start_time(
            (files, vec![]),
            Default::default(),
            (missing, vec![]),
            start,
            false,
        )
        .await
        .unwrap();
    assert!(
        delta.dirs_to_scan.is_empty(),
        "the new dependency schedules no scan"
    );
    delta.attach_events.iter().any(|(path, _)| path == &f.input)
}
#[tokio::main(flavor = "current_thread")]
async fn main() {
    let changed = probe(false).await;
    let created = probe(true).await;
    println!(r#"{{"demoted":{changed},"demotedMissing":{created}}}"#);
}
