import { NextResponse } from "next/server";
import { fetchSurabayaLiveIg } from "@/lib/meta-ig";

export const dynamic = "force-dynamic";

export async function GET() {
  const data = await fetchSurabayaLiveIg();
  return NextResponse.json(data);
}
