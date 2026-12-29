import type { Metadata } from "next";
import { ContentProvider } from "@/features/catalog/components/content-provider";
import { AssistantPanel } from "@/features/ai-assistance/components/assistant-panel";
import { isAssistantShown } from "@/features/ai-assistance/server/visibility";
import { FloatingWhatsappButton } from "@/features/catalog/components/floating-whatsapp-button";
import { loadPublicSiteContent } from "@/features/catalog/server/content-store";
import { LanguageProvider } from "@/shared/i18n/language-context";
import { requestLanguage } from "@/shared/i18n/request-language";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Gascomp Help Center",
    template: "%s | Gascomp",
  },
  description:
    "Official video tutorials, troubleshooting guides, and FAQs for Gascomp products.",
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const [loaded, language, assistantShown] = await Promise.all([loadPublicSiteContent(), requestLanguage(), isAssistantShown()]);
  return (
    <html lang={language} className="h-full antialiased" data-scroll-behavior="smooth">
      <body className="min-h-full flex flex-col">
        <LanguageProvider initialLanguage={language}>
          <ContentProvider initialContent={loaded.content} storageMode={loaded.storageMode}>
            {children}
            {assistantShown ? <AssistantPanel /> : <FloatingWhatsappButton />}
          </ContentProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
