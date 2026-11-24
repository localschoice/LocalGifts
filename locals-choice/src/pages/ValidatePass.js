import React, { useMemo } from 'react';
import PassResultCard from '../components/PassResultCard';
import { useValidatePass } from '../hooks/usePasses';

function getPassIdFromPath() {
  const segments = window.location.pathname.split('/');
  return segments[segments.length - 1] || null;
}

const ValidatePass = () => {
  const passId = useMemo(() => getPassIdFromPath(), []);
  const { data, isLoading, error } = useValidatePass(passId);

  if (!passId) {
    return <PassResultCard result={null} error="no-id" />;
  }

  return <PassResultCard result={data} isLoading={isLoading} error={error} />;
};

export default ValidatePass;
