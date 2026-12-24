import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/adminAuth";
import { serviceClient } from "@/lib/routeAuth";
import { getStripeOrNull } from "@/lib/confirmCards";
import { makeWeatherCall, type WeatherCall } from "@/lib/weatherCall";

// POST /api/admin/sessions/[id]/weather — HQ's weather call for an outdoor
// pop-up. Body: { call: "on" | "off" | "moved", startsAt? }. See lib/weatherCall.ts.
export const maxDuration = 60;

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const authed = await requireAdmin(request);
  if ("error" in authed) return authed.error;
  const { id } = await params;
  const { call, startsAt } = await request.json().catch(() => ({}));
  if (!["on", "off", "moved"].includes(call)) return NextResponse.json({ error: "Choose on, called off or moved." }, { status: 400 });
  const r = await makeWeatherCall(serviceClient(), getStripeOrNull(), id, call as WeatherCall, typeof startsAt === "string" ? startsAt : undefined);
  if ("error" in r) return NextResponse.json({ error: r.error }, { status: r.status });
  return NextResponse.json(r);
}
