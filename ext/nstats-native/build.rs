fn main() {
    #[cfg(target_os = "macos")]
    {
        println!("cargo:rerun-if-changed=src/login.m");
        cc::Build::new()
            .file("src/login.m")
            .flag("-fobjc-arc")
            .flag("-fblocks")
            .compile("nstats_login");
        println!("cargo:rustc-link-lib=framework=AppKit");
    }
}
