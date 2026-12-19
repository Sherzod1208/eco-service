import Script from "next/script";
import { MiniApp } from "./mini-app";

export const metadata = { title: "ECO SERVICE" };

export default function MiniAppPage() {
  return (
    <>
      <Script src="https://telegram.org/js/telegram-web-app.js" strategy="beforeInteractive" />
      <MiniApp />
    </>
  );
}
