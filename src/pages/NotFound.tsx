import { Link, useLocation } from "react-router-dom";
import { useEffect } from "react";
import SEO from "@/components/SEO";

const NotFound = () => {
  const location = useLocation();

  useEffect(() => {
    console.error("404 Error: User attempted to access non-existent route:", location.pathname);
  }, [location.pathname]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted px-4">
      <SEO title="Page Not Found" description="The page you requested could not be found on BeeYield." noindex />
      <div className="text-center max-w-md">
        <h1 className="mb-3 text-5xl font-bold text-foreground">404</h1>
        <p className="mb-6 text-lg text-muted-foreground">
          The page you are looking for doesn&apos;t exist or has moved.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-4">
          <Link to="/" className="text-primary font-medium underline hover:text-primary/90">
            Return to Home
          </Link>
          <Link to="/blogs" className="text-muted-foreground underline hover:text-foreground">
            Browse Field Journal
          </Link>
          <Link to="/contact" className="text-muted-foreground underline hover:text-foreground">
            Contact Support
          </Link>
        </div>
      </div>
    </div>
  );
};

export default NotFound;
