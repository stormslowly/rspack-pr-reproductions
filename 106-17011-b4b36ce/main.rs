use std::{
    fs, io,
    path::{Path, PathBuf},
    sync::atomic::{AtomicUsize, Ordering},
};

use rspack_resolver::{FileMetadata, FileSystem, ResolveOptions, ResolverGeneric};

struct MeteredFs<'a> {
    metadata_calls: &'a AtomicUsize,
}

#[async_trait::async_trait]
impl FileSystem for MeteredFs<'_> {
    async fn read(&self, path: &Path) -> io::Result<Vec<u8>> {
        fs::read(path)
    }

    async fn read_to_string(&self, path: &Path) -> io::Result<String> {
        fs::read_to_string(path)
    }

    async fn metadata(&self, path: &Path) -> io::Result<FileMetadata> {
        self.metadata_calls.fetch_add(1, Ordering::Relaxed);
        fs::metadata(path).map(Into::into)
    }

    async fn symlink_metadata(&self, path: &Path) -> io::Result<FileMetadata> {
        fs::symlink_metadata(path).map(Into::into)
    }

    async fn canonicalize(&self, path: &Path) -> io::Result<PathBuf> {
        fs::canonicalize(path)
    }
}

#[tokio::main(flavor = "current_thread")]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    #[cfg(not(feature = "static-counter"))]
    let counter = AtomicUsize::new(0);
    #[cfg(feature = "static-counter")]
    static COUNTER: AtomicUsize = AtomicUsize::new(0);

    #[cfg(not(feature = "static-counter"))]
    let metadata_calls = &counter;
    #[cfg(feature = "static-counter")]
    let metadata_calls = &COUNTER;

    let resolver = ResolverGeneric::new_with_file_system(
        MeteredFs { metadata_calls },
        ResolveOptions::default(),
    );
    let context = std::env::current_dir()?.canonicalize()?;
    let result = resolver.resolve(&context, "./entry").await?;
    assert_eq!(result.path(), context.join("entry.js"));
    assert!(metadata_calls.load(Ordering::Relaxed) > 0);
    println!("resolved ./entry to entry.js");
    Ok(())
}
