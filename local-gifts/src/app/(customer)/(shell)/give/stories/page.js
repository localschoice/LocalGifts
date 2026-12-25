/** Give page "Bekijk alles": every available Story for the selected region. See components/give/AllStoriesScreen.jsx. Part of Geven V2. */
import { redirect } from 'next/navigation';
import { AllStoriesScreen } from '@/components/give/AllStoriesScreen';
import { GEVEN_V2 } from '@/lib/gevenV2';

export default function AllStoriesPage() {
  if (!GEVEN_V2) redirect('/give');
  return <AllStoriesScreen />;
}
