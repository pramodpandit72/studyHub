import { Link } from 'react-router-dom';
import { Video, ArrowLeft } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { SEO } from '../components/common/SEO';

export const NotFound = () => {
  const { isAuthenticated } = useAuth();

  return (
    <div className="flex-1 flex flex-col items-center justify-center py-20 px-4 text-center">
      <SEO title="Page Not Found" noindex={true} />
      <div className="w-14 h-14 rounded-2xl bg-emerald-600 text-white dark:bg-emerald-500 dark:text-emerald-950 flex items-center justify-center mb-6">
        <Video size={28} />
      </div>
      <h1 className="text-3xl font-bold text-text-primary">404 — Page Not Found</h1>
      <p className="text-sm text-text-secondary mt-2 max-w-sm">
        The meeting room or page you are looking for does not exist or has been moved.
      </p>
      <div className="mt-6">
        <Link to={isAuthenticated ? '/dashboard' : '/'} className="btn btn-primary btn-sm flex items-center gap-2">
          <ArrowLeft size={16} />
          <span>{isAuthenticated ? '← Back to Dashboard' : '← Back to Home'}</span>
        </Link>
      </div>
    </div>
  );
};
