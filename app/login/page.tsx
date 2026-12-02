import type { Metadata } from 'next';
import { SignInForm } from '@/src/components/auth/SignInForm';

export const metadata: Metadata = { title: 'Staff sign-in' };

export default function StaffLoginPage() {
  return (
    <div className="min-h-screen flex items-center justify-center px-4 py-8 bg-[#f5f1ec]">
      <div className="w-full max-w-[420px] bg-white rounded-2xl border border-[#2a2322]/10 shadow-sm p-6 md:p-8">
        <h1 className="text-2xl font-bold uppercase tracking-wide text-[#2a2322]" style={{ fontFamily: 'var(--font-oswald)' }}>Staff sign-in</h1>
        <p className="text-sm text-[#5b5150] mt-1 mb-5">For Jovanne’s Meat Shop staff accounts.</p>
        <SignInForm variant="staff" />
      </div>
    </div>
  );
}
