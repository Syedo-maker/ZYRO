import { AccountDetails } from '../../components/account/AccountDetails'
import { Devices } from '../../components/account/Devices'
import { PageHeader } from '../../components/page/PageHeader'

/** The signed-in person's own account, the same whichever store they are in. */
export function AccountPage() {
  return (
    <div className="flex max-w-3xl flex-col gap-5">
      <PageHeader title="Your account" />
      <AccountDetails />
      <Devices />
    </div>
  )
}
