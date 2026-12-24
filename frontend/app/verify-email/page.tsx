import AuthLayout from "@/components/auth/AuthLayout";
import AccountEmailForm from "@/components/auth/AccountEmailForm";

export const metadata = { referrer: "no-referrer" } as const;

export default function VerifyEmailPage() {
  return <AuthLayout><AccountEmailForm mode="verify" /></AuthLayout>;
}
