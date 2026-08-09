use std::env;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

fn main() {
    let manifest_dir = PathBuf::from(env::var_os("CARGO_MANIFEST_DIR").unwrap());
    let root = manifest_dir.join("../..");
    let icon = root
        .join("apps/nova-shell/src/brand/generated/nova-logo.ico")
        .normalize();

    println!("cargo:rerun-if-changed={}", icon.display());
    println!("cargo:rerun-if-changed=../../apps/nova-shell/src/brand/nova-brand.json");

    if env::var_os("CARGO_CFG_WINDOWS").is_none() {
        return;
    }
    if !icon.is_file() {
        println!(
            "cargo:warning=Nova Browser icon was not embedded because {} is missing; run npm run brand:assets --prefix apps/nova-shell before packaging",
            icon.display()
        );
        return;
    }

    let Some(rc) = find_resource_compiler() else {
        println!("cargo:warning=Nova Browser icon was not embedded because rc.exe was not found");
        return;
    };
    let out_dir = PathBuf::from(env::var_os("OUT_DIR").unwrap());
    let rc_file = out_dir.join("nova-browser.rc");
    let res_file = out_dir.join("nova-browser.res");
    let icon_path = escape_rc_path(&icon);
    fs::write(
        &rc_file,
        format!(
            r#"1 ICON "{icon_path}"

1 VERSIONINFO
FILEVERSION 0,1,0,0
PRODUCTVERSION 0,1,0,0
FILEFLAGSMASK 0x3fL
FILEFLAGS 0x0L
FILEOS 0x40004L
FILETYPE 0x1L
FILESUBTYPE 0x0L
BEGIN
  BLOCK "StringFileInfo"
  BEGIN
    BLOCK "040904b0"
    BEGIN
      VALUE "CompanyName", "Nova\0"
      VALUE "FileDescription", "Nova Browser\0"
      VALUE "FileVersion", "0.1.0.0\0"
      VALUE "InternalName", "nova-browser\0"
      VALUE "OriginalFilename", "nova-browser.exe\0"
      VALUE "ProductName", "Nova Browser\0"
      VALUE "ProductVersion", "0.1.0.0\0"
    END
  END
  BLOCK "VarFileInfo"
  BEGIN
    VALUE "Translation", 0x0409, 1200
  END
END
"#
        ),
    )
    .expect("Nova Browser resource file is written");

    let output = Command::new(&rc)
        .arg("/nologo")
        .arg("/fo")
        .arg(&res_file)
        .arg(&rc_file)
        .output()
        .expect("rc.exe starts");
    if !output.status.success() {
        panic!(
            "rc.exe failed while embedding Nova Browser icon: {}\n{}",
            String::from_utf8_lossy(&output.stdout),
            String::from_utf8_lossy(&output.stderr)
        );
    }

    println!(
        "cargo:rustc-link-arg-bin=turing-nova={}",
        res_file.display()
    );
}

fn find_resource_compiler() -> Option<PathBuf> {
    if let Some(configured) = env::var_os("RC") {
        let path = PathBuf::from(configured);
        if is_executable_candidate(&path) {
            return Some(path);
        }
    }
    [
        "C:/Program Files (x86)/Windows Kits/10/bin/10.0.26100.0/x64/rc.exe",
        "C:/Program Files (x86)/Windows Kits/10/bin/10.0.19041.0/x64/rc.exe",
    ]
    .into_iter()
    .map(PathBuf::from)
    .find(|path| is_executable_candidate(path))
    .or_else(|| {
        let path = PathBuf::from("rc.exe");
        if path
            .file_name()
            .is_some_and(|name| name.to_string_lossy().eq_ignore_ascii_case("rc.exe"))
        {
            Some(path)
        } else {
            None
        }
    })
}

fn is_executable_candidate(path: &Path) -> bool {
    path.file_name()
        .is_some_and(|name| name.to_string_lossy().eq_ignore_ascii_case("rc.exe"))
        && path.is_file()
}

fn escape_rc_path(path: &Path) -> String {
    path.to_string_lossy().replace('\\', "\\\\")
}

trait NormalizePath {
    fn normalize(self) -> PathBuf;
}

impl NormalizePath for PathBuf {
    fn normalize(self) -> PathBuf {
        let mut normalized = PathBuf::new();
        for component in self.components() {
            match component {
                std::path::Component::ParentDir => {
                    normalized.pop();
                }
                std::path::Component::CurDir => {}
                _ => normalized.push(component.as_os_str()),
            }
        }
        normalized
    }
}
