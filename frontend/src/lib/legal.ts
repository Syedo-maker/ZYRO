/**
 * Who runs ZYRO, for the Terms of Service and the Privacy Policy. People reach ZYRO through the contact page's
 * form, so no address is published or invented. The details still to be added are listed in
 * documentation/Public_Site_Details_To_Add.md.
 */
export const LEGAL = {
  operator: 'ZYRO',
  /** When the Terms and the Privacy Policy last changed. */
  updated: '1 January 2027',
  /**
   * False until a lawyer has reviewed the Terms and the Privacy Policy. While false, both pages say
   * openly that they are a template not yet reviewed. Set it to true only after that review.
   */
  reviewedByLawyer: false,
} as const
