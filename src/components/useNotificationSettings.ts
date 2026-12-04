"use client";

import { useEffect, useState } from "react";
import { notificationsEnabled, notificationsSupported, subscribeNotificationSettings } from "@/lib/notify";

/** Notification APIs only exist in the browser, so the state is initialised after mount. */
export function useNotificationSettings() {
  const [notif, setNotif] = useState(false);
  const [supported, setSupported] = useState(false);
  useEffect(() => {
    const sync = () => {
      setNotif(notificationsEnabled());
      setSupported(notificationsSupported());
    };
    sync();
    return subscribeNotificationSettings(sync);
  }, []);
  return { notif, setNotif, supported } as const;
}
