import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/timezones";

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const code = searchParams.get("code");
  const oauthError = searchParams.get("error_description") ?? searchParams.get("error");
  const next = safeNextPath(searchParams.get("next"), "/dashboard");

  if (oauthError) {
    const fail = request.nextUrl.clone();
    fail.pathname = "/login";
    fail.search = "";
    fail.searchParams.set("error", oauthError);
    return NextResponse.redirect(fail);
  }

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const target = request.nextUrl.clone();
      target.pathname = next;
      target.search = "";
      return NextResponse.redirect(target);
    }

    const fail = request.nextUrl.clone();
    fail.pathname = "/login";
    fail.search = "";
    fail.searchParams.set("error", error.message);
    return NextResponse.redirect(fail);
  }

  const fail = request.nextUrl.clone();
  fail.pathname = "/login";
  fail.search = "";
  fail.searchParams.set("error", "Sign-in was canceled or expired. Please try again.");
  return NextResponse.redirect(fail);
}
