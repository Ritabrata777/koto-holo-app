#[cfg(target_os = "android")]
use tauri::Manager;

#[cfg(target_os = "android")]
struct AndroidBridge(tauri::plugin::PluginHandle<tauri::Wry>);

#[cfg(target_os = "android")]
#[tauri::command]
async fn mobile_action(
    bridge: tauri::State<'_, AndroidBridge>,
    action: String,
    payload: serde_json::Value,
) -> Result<serde_json::Value, String> {
    match action.as_str() {
        "session" | "token" | "signIn" | "signOut" | "pay" | "shareInvite" | "savePng"
        | "haptic" | "takeInvite" | "appVersion" | "downloadUpdate" | "downloadProgress"
        | "installUpdate" | "notesShown" => bridge
            .0
            .run_mobile_plugin_async(&action, payload)
            .await
            .map_err(|err| err.to_string()),
        _ => Err("Unsupported Android action".into()),
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let builder = tauri::Builder::default();
    #[cfg(target_os = "android")]
    let builder = builder
        .plugin(
            tauri::plugin::Builder::<tauri::Wry, ()>::new("koto-mobile")
                .setup(|app, api| {
                    let bridge =
                        api.register_android_plugin("app.kotoholo.mobile", "MobileBridge")?;
                    app.manage(AndroidBridge(bridge));
                    Ok(())
                })
                .build(),
        )
        .invoke_handler(tauri::generate_handler![mobile_action]);
    builder
        .run(tauri::generate_context!())
        .expect("could not start Koto Holo");
}
