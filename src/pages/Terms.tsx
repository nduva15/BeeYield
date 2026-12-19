import React from 'react';
import { Link } from 'react-router-dom';
import { Container, Section } from '@/components/ui/layout';
import { BeeYieldPageShell } from '@/components/beeyield/BeeYieldUI';
import SEO from '@/components/SEO';
import Breadcrumbs from '@/components/Breadcrumbs';

const BREADCRUMBS = [
    { name: 'Home', path: '/' },
    { name: 'Terms of Service', path: '/terms' },
];

const Terms = () => {
    return (
        <BeeYieldPageShell>
            <SEO
                title="Terms of Service"
                description="Terms governing BeeYield's precision pollination services, IoT platforms, HoneyTrace QR, and online raw honey shop."
                url="/terms"
                breadcrumbs={BREADCRUMBS}
            />
            <Container className="py-20">
                <Section>
                    <div className="max-w-4xl mx-auto">
                        <Breadcrumbs items={BREADCRUMBS} className="mb-6" />
                        <div className="prose max-w-none">
                            <h1>Terms of Service</h1>
                            <p>Last updated: December 18, 2026</p>

                            <h2>1. Agreement to Terms</h2>
                            <p>
                                By accessing BeeYield&apos;s website, ordering traceable honey, using HoneyTrace QR verification, or engaging our precision pollination and apiary monitoring services, you agree to be bound by these Terms of Service.
                            </p>

                            <h2>2. Intellectual Property</h2>
                            <p>
                                The website, frames-per-acre methodology materials, HoneyTrace platform, software, graphics, and editorial content remain the exclusive property of BeeYield and its licensors.
                            </p>

                            <h2>3. User Accounts &amp; Field Data</h2>
                            <p>
                                When you create an account or submit a pollination request, you agree to provide accurate, complete, and current information so our team can safely plan colony placements and fulfill deliveries.
                            </p>

                            <h2>4. Pollination Services &amp; Agricultural Outcomes</h2>
                            <p>
                                While partner farms have observed measurable yield improvements using BeeYield&apos;s precision pollination model, actual agricultural yields depend on weather, soil, irrigation, pesticide practices, and crop management outside our control.
                            </p>

                            <h2>5. Limitation of Liability</h2>
                            <p>
                                To the fullest extent permitted by law, BeeYield, its directors, employees, partners, agents, suppliers, and affiliates shall not be liable for any indirect, incidental, special, consequential, or punitive damages arising from use of our site or services.
                            </p>

                            <h2>6. Governing Law &amp; Contact</h2>
                            <p>
                                These Terms are governed by the laws of Kenya. For questions regarding these Terms, please{' '}
                                <Link to="/contact">contact us</Link> or email{' '}
                                <a href="mailto:info@beeyield.com">info@beeyield.com</a>.
                            </p>
                        </div>
                    </div>
                </Section>
            </Container>
        </BeeYieldPageShell>
    );
};

export default Terms;
