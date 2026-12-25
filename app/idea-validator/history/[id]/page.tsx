import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import IdeaValidatorPageClient from "../../IdeaValidatorPageClient";

export const metadata = { title: "Idea Validator Run | CorePragya" };

export default async function IdeaValidatorDetailPage(props: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await props.params;
  const cookieStore = await cookies();

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
      },
    }
  );

  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const {
    data: { session },
  } = await supabase.auth.getSession();

  return (
    <IdeaValidatorPageClient
      accessToken={session?.access_token ?? null}
      user={user}
      initialJobId={id}
    />
  );
}
