import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/timezones";

const VALID_TYPES = new Set<EmailOtpType>([
  "signup",
  "invite",
  "magiclink",
  "recovery",
  "email_change",
  "email",
]);

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const tokenHash = searchParams.get("token_hash");
  const typeParam = searchParams.get("type") as EmailOtpType | null;
  const code = searchParams.get("code");
  const nextParam = searchParams.get("next");

  const defaultNext = typeParam === "recovery" ? "/update-password" : "/dashboard";
  const next = safeNextPath(nextParam, defaultNext);

  const supabase = await createClient();

  if (tokenHash && typeParam && VALID_TYPES.has(typeParam)) {
    const { error } = await supabase.auth.verifyOtp({
      type: typeParam,
      token_hash: tokenHash,
    });

    if (!error) {
      const target = request.nextUrl.clone();
      target.pathname = typeParam === "recovery" ? "/update-password" : next;
      target.search = "";
      return NextResponse.redirect(target);
    }

    const fail = request.nextUrl.clone();
    fail.pathname = "/login";
    fail.search = "";
    fail.searchParams.set("error", error.message);
    return NextResponse.redirect(fail);
  }

  if (code) {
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
  fail.searchParams.set("error", "Invalid or expired confirmation link.");
  return NextResponse.redirect(fail);
}

