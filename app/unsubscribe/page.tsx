import { redirect } from "next/navigation"

export const metadata = {
  title: "Unsubscribe | Dooty Done",
  robots: { index: false, follow: false },
}

type UnsubscribePageProps = {
  searchParams: Promise<{ token?: string }>
}

export default async function UnsubscribePage({ searchParams }: UnsubscribePageProps) {
  const params = await searchParams
  const token = params.token

  if (!token) {
    redirect("/preferences")
  }

  redirect(`/preferences?token=${encodeURIComponent(token)}`)
}
