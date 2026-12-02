include!(concat!(env!("CARGO_MANIFEST_DIR"), "/src/lib.rs"));

/* MODE */

fn value(entries: &TimeInfoEntries, key: &InternedPath) -> &'static str {
  let values: Vec<_> = entries.iter().filter(|(p, _)| p == &key.to_string_lossy()).collect();
  assert_eq!(values.len(), 1);
  match values[0].1 {
    TimeInfoEntry::Null => "null",
    TimeInfoEntry::ExistenceOnlyTimeEntry => "exists",
    TimeInfoEntry::OnlySafeTimeEntry { safe_time } if safe_time > 0 => "safe-time",
    ref unexpected => panic!("unexpected timestamp: {unexpected:?}"),
  }
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
  let root = tempfile::tempdir().unwrap();
  let path = InternedPath::from(root.path().join("optional-templates"));
  let state = State::default();
  register(&state, &path).await;
  let read = || {
    let (files, dirs) = state.collect_time_info_entries();
    [value(&files, &path), value(&dirs, &path)]
  };
  let absent = read();
  std::fs::create_dir(path.as_path()).unwrap();
  assert!(path.is_dir());
  let restored = read();
  println!(r#"{{"absent":{absent:?},"restored":{restored:?}}}"#);
}
