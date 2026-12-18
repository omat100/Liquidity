// one C++ engine (WinterHacks) per started session, since the engine only holds one world
use futures_util::{SinkExt, StreamExt};
use tokio::{
    process::{Child, Command},
    sync::{broadcast, mpsc},
    task::JoinHandle,
};
use tokio_tungstenite::{connect_async, tungstenite::Message};
use uuid::Uuid;

use crate::state::SharedState;

pub struct Engine {
    pub tx: mpsc::UnboundedSender<String>, // messages for the engine
    child: Child,
    task: JoinHandle<()>,
}

// removing the engine from the state stops it
impl Drop for Engine {
    fn drop(&mut self) {
        self.task.abort();
        let _ = self.child.start_kill();
    }
}

pub async fn start(
    state: SharedState,
    session_id: Uuid,
    room: broadcast::Sender<String>,
) -> Result<Engine, String> {
    // ask the os for a free port
    let port = std::net::TcpListener::bind("127.0.0.1:0")
        .and_then(|l| l.local_addr())
        .map_err(|e| e.to_string())?
        .port();
    let bin = std::env::var("ENGINE_BIN").unwrap_or("../core/build/WinterHacks".to_string());
    let child = Command::new(&bin)
        .env("MARKETTWIN_WS_PORT", port.to_string())
        .env("MARKETTWIN_WS_HOST", "127.0.0.1") // only reachable through this server
        .stdout(std::process::Stdio::null())
        .kill_on_drop(true)
        .spawn()
        .map_err(|e| format!("Can't start engine {bin}: {e}"))?;

    // the engine needs a moment before it listens
    let mut socket = None;
    for _ in 0..50 {
        if let Ok((ws, _)) = connect_async(format!("ws://127.0.0.1:{port}")).await {
            socket = Some(ws);
            break;
        }
        tokio::time::sleep(std::time::Duration::from_millis(100)).await;
    }
    let (mut write, mut read) = socket.ok_or("Engine didn't start".to_string())?.split();

    let (tx, mut rx) = mpsc::unbounded_channel::<String>();
    let task = tokio::spawn(async move {
        loop {
            tokio::select! {
                Some(text) = rx.recv() => {
                    if write.send(Message::Text(text.into())).await.is_err() {
                        break;
                    }
                }
                message = read.next() => match message {
                    Some(Ok(Message::Text(text))) => {
                        let text = text.to_string();
                        // keep the latest park so players who join later get it
                        if text.starts_with(r#"{"type":"state."#) {
                            if let Ok(mut value) = serde_json::from_str::<serde_json::Value>(&text) {
                                let mut state = state.write().await;
                                if let Some(session) = state.sessions.get_session_mut(session_id) {
                                    session.park = value["state"].take();
                                }
                            }
                        }
                        let _ = room.send(text);
                    }
                    Some(Ok(_)) => {}
                    _ => break,
                },
            }
        }
    });

    let _ = tx.send(r#"{"type":"state.get"}"#.to_string());
    Ok(Engine { tx, child, task })
}
