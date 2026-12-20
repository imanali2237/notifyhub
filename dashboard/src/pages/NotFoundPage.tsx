import { Link } from 'react-router';

export function NotFoundPage() {
  return (
    <div className="py-16 text-center">
      <p className="text-sm font-semibold text-indigo-600">404</p>
      <h1 className="mt-2 text-2xl font-semibold">Page not found</h1>
      <Link
        to="/"
        className="mt-6 inline-block text-sm font-medium text-indigo-600"
      >
        Back to the overview
      </Link>
    </div>
  );
}
