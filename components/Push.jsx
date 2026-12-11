"use client";
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

// Capture the browser's "install app" prompt as early as possible.
if (typeof window !== "undefined") window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); window.__evInstall = e; });

const KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
const u8 = (b64) => { const p = "=".repeat((4 - (b64.length % 4)) % 4), s = atob((b64 + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from([...s].map((c) => c.charCodeAt(0))); };

export function registerSW() { if (typeof navigator !== "undefined" && "serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {}); }

export function usePush(me) {
  const supported = typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const [subscribed, setSubscribed] = useState(false), [perm, setPerm] = useState(supported ? Notification.permission : "unsupported"), [err, setErr] = useState(""), [canInstall, setCanInstall] = useState(false), [installed, setInstalled] = useState(false);
  useEffect(() => {
    setInstalled(window.matchMedia?.("(display-mode: standalone)").matches || navigator.standalone === true);
    setCanInstall(!!window.__evInstall);
    const h = () => setCanInstall(true); window.addEventListener("beforeinstallprompt", h);
    const d = () => { setInstalled(true); setCanInstall(false); }; window.addEventListener("appinstalled", d);
    if (supported) navigator.serviceWorker.ready.then((r) => r.pushManager.getSubscription()).then((s) => setSubscribed(!!s)).catch(() => {});
    return () => { window.removeEventListener("beforeinstallprompt", h); window.removeEventListener("appinstalled", d); };
  }, []);
  async function subscribe() {
    setErr("");
    if (!KEY) return setErr("Push isn’t configured yet (the site owner needs to add NEXT_PUBLIC_VAPID_PUBLIC_KEY).");
    try {
      const p = await Notification.requestPermission(); setPerm(p);
      if (p !== "granted") return setErr("Notifications are blocked. Allow them in your browser’s site settings.");
      const reg = await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: u8(KEY) }));
      const j = sub.toJSON();
      const { error } = await supabase.from("push_subscriptions").upsert({ user_id: me.id, endpoint: j.endpoint, p256dh: j.keys.p256dh, auth: j.keys.auth }, { onConflict: "endpoint" });
      if (error) throw error; setSubscribed(true);
    } catch (e) { setErr(e.message || "Couldn’t turn on push notifications."); }
  }
  async function unsubscribe() {
    try { const reg = await navigator.serviceWorker.ready, sub = await reg.pushManager.getSubscription(); if (sub) { await supabase.from("push_subscriptions").delete().eq("endpoint", sub.endpoint); await sub.unsubscribe(); } setSubscribed(false); } catch (e) { setErr(e.message); }
  }
  async function install() { const e = window.__evInstall; if (!e) return; e.prompt(); await e.userChoice; window.__evInstall = null; setCanInstall(false); }
  const ios = typeof navigator !== "undefined" && /iphone|ipad|ipod/i.test(navigator.userAgent);
  return { supported, hasKey: !!KEY, perm, subscribed, subscribe, unsubscribe, canInstall, install, installed, ios, err };
}
