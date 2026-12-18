import type { Metadata } from "next";

import { DeviceAlertsView } from "./device-alerts-view";

export const metadata: Metadata = { title: "تنبيهات الأجهزة" };

export default function DeviceAlertsPage() {
  return <DeviceAlertsView />;
}
