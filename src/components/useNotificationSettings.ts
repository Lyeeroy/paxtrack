"use client";

import { useEffect, useState } from "react";
import { notificationsEnabled, notificationsSupported } from "@/lib/notify";

/** Notification APIs only exist in the browser, so the state is initialised after mount. */
export function useNotificationSettings() {
  const [notif, setNotif] = useState(false);
  const [supported, setSupported] = useState(false);
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect -- notification APIs only exist in the browser */
    setNotif(notificationsEnabled());
    setSupported(notificationsSupported());
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);
  return { notif, setNotif, supported } as const;
}
