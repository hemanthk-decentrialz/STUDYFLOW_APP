import AuthLayout from "@/components/auth/AuthLayout";
import AccountEmailForm from "@/components/auth/AccountEmailForm";

export default function ForgotPasswordPage() {
  return <AuthLayout><AccountEmailForm mode="forgot" /></AuthLayout>;
}
