import { SignIn } from "@clerk/nextjs";
import LangToggle from "@/components/LangToggle";

export default function Page() {
  return (
    <main className="relative grid min-h-screen place-items-center p-4">
      <div className="absolute end-4 top-4"><LangToggle /></div>
      <SignIn />
    </main>
  );
}
