use std::{fs, sync::atomic::AtomicUsize, time::Duration};

struct Inputs {
    _tmp: tempfile::TempDir,
    input: InternedPath,
    start: SystemTime,
    calls: Arc<AtomicUsize>,
}
impl Inputs {
    fn new(siblings: usize) -> Self {
        let tmp = tempfile::tempdir().unwrap();
        for i in 0..siblings {
            fs::write(tmp.path().join(format!("asset-{i}")), "").unwrap();
        }
        let path = tmp.path().join("manifest.json");
        let start = SystemTime::now() - Duration::from_millis(100);
        fs::write(&path, "{}").unwrap();
        Self { _tmp: tmp, input: path.into(), start, calls: Arc::default() }
    }
    fn matcher(&self) -> FsWatcherIgnored {
        let calls = Arc::clone(&self.calls);
        FsWatcherIgnored::Function(Arc::new(move |name| {
            if std::path::Path::new(&name).file_name().unwrap().to_string_lossy().starts_with("asset-") {
                calls.fetch_add(1, Ordering::Relaxed);
            }
            Box::pin(async { false })
        }))
    }
}
#[tokio::main(flavor = "current_thread")]
async fn main() {
    let plain = trial(Inputs::new(0)).await;
    let wide = trial(Inputs::new(8192)).await;
    println!(r#"{{"plain":{plain},"wide":{wide}}}"#);
}
