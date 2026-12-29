const registrations = [
    { icon: 'icp', label: '浙ICP备2025191628号-1', href: 'https://beian.miit.gov.cn/#/Integrated/index' },
    {
        icon: 'ga',
        label: '浙公网安备33021202003983号',
        href: 'https://beian.mps.gov.cn/#/query/webSearch?code=33021202003983',
    },
    { icon: 'moe', label: '萌ICP备20256889号', href: 'https://icp.gov.moe/?keyword=20256889' },
];

export default function RegistrationFooter() {
    if (window.location.hostname !== 'hrt.x0xj.top') return null;
    return (
        <footer className="mt-5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs text-[var(--text-muted)]">
            {registrations.map(({ icon, href, label }) => (
                <a
                    key={icon}
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 py-1 hover:underline"
                >
                    <img src={`/foot-${icon}.png`} width="16" height="16" className="object-contain" alt="" />
                    {label}
                </a>
            ))}
        </footer>
    );
}
