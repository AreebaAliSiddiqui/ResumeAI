import * as React from 'react';
import { translate } from '@/i18n/translate';
import {
  Body,
  Button,
  Container,
  Head,
  Heading,
  Hr,
  Html,
  Preview,
  Section,
  Text,
} from '@react-email/components';
import type { ReactNode } from 'react';

interface TailorEmailShellProps {
  preview: string;
  heading: string;
  children: ReactNode;
  ctaLabel?: string;
  ctaUrl?: string;
  footerNote?: string;
}

export function TailorEmailShell({
  preview,
  heading,
  children,
  ctaLabel,
  ctaUrl,
  footerNote = translate('EmailsTailorEmailShell.ifYouDidNotRequestThis'),
}: TailorEmailShellProps) {
  return (
    <Html>
      <Head />
      <Preview>{preview}</Preview>
      <Body style={bodyStyle}>
        <Container style={containerStyle}>
          <Section style={headerStyle}>
            <Text style={brandStyle}>{translate('EmailsTailorEmailShell.tailor')}</Text>
          </Section>
          <Section style={contentStyle}>
            <Heading style={headingStyle}>{heading}</Heading>
            {children}
            {ctaLabel && ctaUrl ? (
              <Section style={ctaWrapperStyle}>
                <Button href={ctaUrl} style={buttonStyle}>
                  {ctaLabel}
                </Button>
              </Section>
            ) : null}
            <Hr style={hrStyle} />
            <Text style={footerStyle}>{footerNote}</Text>
          </Section>
        </Container>
      </Body>
    </Html>
  );
}

const bodyStyle = {
  backgroundColor: '#f5f4f0',
  // eslint-disable-next-line local/no-hardcoded-ui-text -- font names
  fontFamily: 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  margin: '0',
  padding: '32px 16px',
};

const containerStyle = {
  backgroundColor: '#ffffff',
  border: '1px solid #e4e2dc',
  borderRadius: '14px',
  margin: '0 auto',
  maxWidth: '540px',
  overflow: 'hidden',
};

const headerStyle = {
  backgroundColor: '#132a1e',
  padding: '20px 28px',
};

const brandStyle = {
  color: '#f5f4f0',
  fontSize: '15px',
  fontWeight: '700',
  letterSpacing: '0.16em',
  margin: '0',
};

const contentStyle = {
  padding: '28px',
};

const headingStyle = {
  color: '#171918',
  fontSize: '20px',
  fontWeight: '600',
  lineHeight: '28px',
  margin: '0 0 12px',
};

export const paragraphStyle = {
  color: '#4b504d',
  fontSize: '14px',
  lineHeight: '22px',
  margin: '0 0 16px',
};

const ctaWrapperStyle = {
  margin: '24px 0',
};

const buttonStyle = {
  backgroundColor: '#132a1e',
  borderRadius: '8px',
  color: '#ffffff',
  display: 'inline-block',
  fontSize: '14px',
  fontWeight: '600',
  padding: '12px 22px',
  textDecoration: 'none',
};

const hrStyle = {
  borderColor: '#e4e2dc',
  margin: '24px 0 16px',
};

const footerStyle = {
  color: '#737874',
  fontSize: '12px',
  lineHeight: '18px',
  margin: '0',
};
