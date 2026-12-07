import { useCallback, useEffect, useState } from 'react';

import { getProducts } from '../services/productService';

/**
 * Carga productos de a una pagina (el backend pagina de a 12) y permite pedir la siguiente.
 * `filters` debe ser estable entre renders (por ejemplo, creado con useMemo).
 */
export function usePaginatedProducts(filters) {
  const [products, setProducts] = useState([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const [requestSeed, setRequestSeed] = useState(0);

  useEffect(() => {
    let mounted = true;
    setLoading(true);
    setError('');

    getProducts({ ...filters, page: 1 })
      .then((data) => {
        if (!mounted) return;
        const results = data.results ?? data;
        setProducts(results);
        setCount(data.count ?? results.length);
        setHasMore(Boolean(data.next));
        setPage(1);
      })
      .catch(() => {
        if (!mounted) return;
        setProducts([]);
        setCount(0);
        setHasMore(false);
        setError('No fue posible cargar los productos para este filtro.');
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [filters, requestSeed]);

  const loadMore = useCallback(async () => {
    const nextPage = page + 1;
    setLoadingMore(true);
    try {
      const data = await getProducts({ ...filters, page: nextPage });
      setProducts((current) => [...current, ...(data.results ?? [])]);
      setHasMore(Boolean(data.next));
      setPage(nextPage);
    } catch {
      setError('No fue posible cargar más productos.');
    } finally {
      setLoadingMore(false);
    }
  }, [filters, page]);

  const retry = useCallback(() => setRequestSeed((value) => value + 1), []);

  return { products, count, hasMore, loading, loadingMore, error, loadMore, retry };
}
