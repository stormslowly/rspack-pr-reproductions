use std::path::PathBuf;
use rspack_resolver::{ResolveOptions, Resolver};

fn main() {
    futures::executor::block_on(async {
        let root = PathBuf::from(std::env::args().nth(1).unwrap());
        let resolver = Resolver::new(ResolveOptions {
            #[cfg(feature = "mapped")]
            package_map: Some(root.join("package-map.json")),
            ..Default::default()
        });
        for request in ["runtime", "#runtime"] {
            match resolver.resolve(&root, request).await {
                Ok(result) => println!("{request}={}", result.path().strip_prefix(&root).unwrap().display()),
                Err(error) => println!("{request}={error}"),
            }
        }
    });
}
