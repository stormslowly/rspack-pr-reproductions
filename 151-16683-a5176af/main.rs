use std::path::{Path, PathBuf};
use rspack_resolver::{ResolveOptions, Resolver, TsconfigOptions, TsconfigReferences};

fn options(root: &Path, _map: &str) -> ResolveOptions {
    ResolveOptions {
        tsconfig: Some(TsconfigOptions {
            config_file: root.join("tsconfig.json"),
            references: TsconfigReferences::Disabled,
        }),
        #[cfg(feature = "mapped")]
        package_map: Some(root.join(_map)),
        ..Default::default()
    }
}

fn main() {
    futures::executor::block_on(async {
        let root = PathBuf::from(std::env::args().nth(1).unwrap());
        let resolver = Resolver::new(options(&root, "map-one.json"));
        let mut ctx = rspack_resolver::ResolveContext::default();
        let resolved = resolver.resolve_with_context(&root, "@alias", &mut ctx).await.unwrap();
        let tracks = |file: &str| ctx.file_dependencies.iter().any(|p| p.as_path() == root.join(file));
        println!("alias={} tracks_tsconfig={} tracks_map={}", resolved.path().strip_prefix(&root).unwrap().display(),
            tracks("tsconfig.json"), tracks("map-one.json"));
        #[cfg(feature = "mapped")]
        {
            let mut direct = rspack_resolver::ResolveContext::default();
            resolver.resolve_with_context(&root, "preset/tsconfig.json", &mut direct).await.unwrap();
            println!("direct_tracks_map={}", direct.file_dependencies.iter().any(|p| p.as_path() == root.join("map-one.json")));
            std::fs::copy(root.join("map-two.json"), root.join("map-one.json")).unwrap();
            let fresh = Resolver::new(options(&root, "map-one.json"));
            let updated = fresh.resolve(&root, "@alias").await.unwrap();
            println!("after_map_edit={}", updated.path().strip_prefix(&root).unwrap().display());
        }
    });
}
