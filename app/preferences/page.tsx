import PreferencesClient from "./PreferencesClient"

export const metadata = {
  title: "Email Preferences | Dooty Done",
  robots: { index: false, follow: false },
}

type PreferencesPageProps = {
  searchParams: Promise<{ token?: string }>
}

export default async function PreferencesPage({ searchParams }: PreferencesPageProps) {
  const params = await searchParams
  return <PreferencesClient token={params.token || ""} />
}
