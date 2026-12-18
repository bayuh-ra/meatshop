import { redirect } from 'next/navigation';
import { PlatformLayout } from '@/app/platform/_components/platform-layout';
import { requirePlatformPage } from '@/components/rbac/platform-guard';
import { findOwnProfile } from '@/services/platform/profile';
import { LOGIN } from '@/constants/routes';
import { PasswordForm } from '@/components/auth/password-form';
import { NameForm } from './_components/profile-forms';

// The logged-in LAP IT account's own details.
export default async function ProfilePage() {
  const me = await requirePlatformPage();
  const profile = await findOwnProfile(me.id);
  if (!profile) redirect(LOGIN.platform);
  return (
    <PlatformLayout title="My Profile">
      <div className="grid gap-4 lg:grid-cols-2 max-w-4xl">
        <section className="bg-white rounded-xl border border-gray-200 p-5">
          <h2 className="font-semibold text-gray-900 mb-3">Account</h2>
          <dl className="text-sm grid grid-cols-[7rem_1fr] gap-y-2 mb-4">
            <dt className="text-gray-500">Username</dt><dd className="text-gray-900">@{profile.username ?? '—'}</dd>
            <dt className="text-gray-500">Email</dt><dd className="text-gray-900 break-all">{profile.email}</dd>
            <dt className="text-gray-500">Role</dt><dd className="text-gray-900">{profile.role?.name ?? 'Super Admin'}</dd>
          </dl>
          <NameForm name={profile.name} />
        </section>
        <section className="bg-white rounded-xl border border-gray-200 p-5">
          <h2 className="font-semibold text-gray-900 mb-1">Change password</h2>
          <p className="text-xs text-gray-500 mb-3">Your other devices are logged out after the change.</p>
          <PasswordForm />
        </section>
      </div>
    </PlatformLayout>
  );
}
