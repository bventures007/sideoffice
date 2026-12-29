/** Back the pulse with dark ink so it stays visible on light surfaces, just like the favicon. */
export function PublicMark() {
  return (
    <svg className="symbol" viewBox="0 0 48 48" fill="currentColor" aria-hidden>
      <rect x="2" y="6" width="44" height="36" rx="7" fill="#111214" />
      <path d="M2 21V13C2 5.6 5.6 2 13 2H35C42.5 2 46 5.6 46 13V21H34.6C33 21 32.2 21.6 31.7 23L29.5 29.1L23.3 10.8C22.5 8.1 19.2 8.1 18.1 10.7L13.6 21Z M2 26.8H15.2C16.9 26.8 17.8 26 18.4 24.7L20.3 19.9L26.6 38.2C27.5 40.9 30.9 41 31.9 38.3L36.2 26.8H46V35Q46 46 35 46H13Q2 46 2 35Z" />
    </svg>
  );
}
