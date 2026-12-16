export default function PageHeader({ title, description, children }) {
  return <header className="heading team-banner">
    <div>
      <h1>{title}</h1>
      {description && <p className="team-intro">{description}</p>}
    </div>
    {children}
  </header>;
}
