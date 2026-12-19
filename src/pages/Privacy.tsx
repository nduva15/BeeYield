import React from 'react';
import { Link } from 'react-router-dom';
import { Container, Section } from '@/components/ui/layout';
import { BeeYieldPageShell } from '@/components/beeyield/BeeYieldUI';
import SEO from '@/components/SEO';
import Breadcrumbs from '@/components/Breadcrumbs';

const BREADCRUMBS = [
    { name: 'Home', path: '/' },
    { name: 'Privacy Policy', path: '/privacy' },
];

const Privacy = () => {
    return (
        <BeeYieldPageShell>
            <SEO
                title="Privacy Policy"
                description="How BeeYield collects, uses, and protects your personal, farm, and order data under Kenya's Data Protection Act."
                url="/privacy"
                breadcrumbs={BREADCRUMBS}
            />
            <Container className="py-20">
                <Section>
                    <div className="max-w-4xl mx-auto">
                        <Breadcrumbs items={BREADCRUMBS} className="mb-6" />
                        <div className="prose max-w-none">
                            <h1>Privacy Policy</h1>
                            <p>Last updated: December 18, 2026</p>

                            <h2>1. Introduction</h2>
                            <p>
                                Welcome to BeeYield (&ldquo;we,&rdquo; &ldquo;our,&rdquo; or &ldquo;us&rdquo;). We operate from Kibwezi, Makueni County, Kenya, and respect your privacy. This policy explains how we collect, use, store, and safeguard personal and farm data in alignment with Kenya&apos;s Data Protection Act, 2019.
                            </p>

                            <h2>2. Data We Collect</h2>
                            <p>
                                When you request pollination services, order raw honey, verify a HoneyTrace QR batch, or create a BeeYield account, we may collect your name, email address, phone number, delivery location, farm acreage, crop details, and order records. We also collect anonymized website analytics to improve site performance.
                            </p>

                            <h2>3. How We Use Your Data</h2>
                            <p>
                                We use your information to deliver precision pollination plans, process honey and equipment orders, provide colony health alerts through Ceba AI and our IoT platform, respond to inquiries, and meet legal and tax obligations. We do not sell your personal data to third parties.
                            </p>

                            <h2>4. Data Retention &amp; Security</h2>
                            <p>
                                We protect personal data using HTTPS encryption, access-controlled cloud infrastructure, and least-privilege permissions. We retain account and transaction records only for as long as needed to provide services or comply with applicable Kenyan law.
                            </p>

                            <h2>5. Your Rights</h2>
                            <p>
                                You may request access to, correction of, or deletion of your personal data at any time, subject to legal record-keeping requirements.
                            </p>

                            <h2>6. Contact Us</h2>
                            <p>
                                If you have questions about this Privacy Policy or wish to exercise your data rights, please{' '}
                                <Link to="/contact">contact the BeeYield team</Link> or email{' '}
                                <a href="mailto:info@beeyield.com">info@beeyield.com</a>.
                            </p>
                        </div>
                    </div>
                </Section>
            </Container>
        </BeeYieldPageShell>
    );
};

export default Privacy;
