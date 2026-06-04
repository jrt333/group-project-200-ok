import React from "react";
import "./Footer.css";

import { Container, Row, Col, ListGroupItem, ListGroup } from "reactstrap";
import { Link } from "react-router-dom";

const quick__links = [
  {
    path: "/",
    display: "Home",},
    {
    path: "/Itinerary/History",
    display: "History",
  },
 
];

const quick__links2 = [
  {
    path: "/login",
    display: "Login",
  },
  {
    path: "/register",
    display: "Register",
  },
];

const Footer = () => {
  const year = new Date().getFullYear();

  return (
    <footer className="footer">
      <Container>
        <Row>
          <Col lg="3">
            <div className="logo">
              
              <p>
                Welcome to our website, your ultimate travel companion! 
              </p>

              <div className="social__links d-flex align-items-center gap-4">
                <span>
                  <Link to="https://youtube.com">
                    <i className="ri-youtube-fill"></i>
                  </Link>
                </span>
                <span>
                  <Link to="https://facebook.com">
                    <i className="ri-facebook-circle-line"></i>
                  </Link>
                </span>
                <span>
                  <Link to="https://instagram.com">
                    <i className="ri-instagram-line"></i>
                  </Link>
                </span>
                <span>
                  <Link to="https://twitter.com">
                    <i className="ri-twitter-line"></i>
                  </Link>
                </span>
              </div>
            </div>
          </Col>

          <Col lg="3" className="d-none d-lg-block">
            <h5 className="footer__link-title">Discover</h5>

            <ListGroup className="footer__quick-links">
              {quick__links.map((items, index) => (
                <ListGroupItem key={index} className="ps-0 border-0">
                  <Link to={items.path}>{items.display}</Link>
                </ListGroupItem>
              ))}
            </ListGroup>
          </Col>
          <Col lg="3" className="d-none d-lg-block">
            <h5 className="footer__link-title">Quick Links</h5>

            <ListGroup className="footer__quick-links">
              {quick__links2.map((items, index) => (
                <ListGroupItem key={index} className="ps-0 border-0">
                  <Link to={items.path}>{items.display}</Link>
                </ListGroupItem>
              ))}
            </ListGroup>
          </Col>
        <Col lg="3" className="footer__contact-col">
  <h5 className="footer__link-title">Contact</h5>

  <ListGroup className="footer__quick-links">

    {/* Email — one row */}
    <ListGroupItem className="footer-contact-item">
      <div className="footer-contact-row">
        <span className="footer-contact-icon text-warning">
          <i className="ri-mail-line" aria-hidden="true"></i>
        </span>
        <span className="footer-contact-label">Email</span>
        <span className="footer-contact-value">
          <Link to="mailto:dyan913@aucklanduni.ac.nz" className="color-text">
            dyan913@aucklanduni.ac.nz
          </Link>
        </span>
      </div>
    </ListGroupItem>

    {/* Phone — one row */}
    <ListGroupItem className="footer-contact-item">
      <div className="footer-contact-row">
        <span className="footer-contact-icon text-warning">
          <i className="ri-phone-fill" aria-hidden="true"></i>
        </span>
        <span className="footer-contact-label">Phone</span>
        <span className="footer-contact-value">
          <Link to="tel:9876543210">+64 9876543210</Link>
        </span>
      </div>
    </ListGroupItem>

    {/* Address — one row */}
    <ListGroupItem className="footer-contact-item">
      <div className="footer-contact-row">
        <span className="footer-contact-icon text-warning">
          <i className="ri-map-pin-line" aria-hidden="true"></i>
        </span>
        <span className="footer-contact-label">Address</span>
        <span className="footer-contact-value">Auckland, New Zealand</span>
      </div>
    </ListGroupItem>

  </ListGroup>
</Col>
          <Col lg="12" className="text-center pt-2 pt-lg-5 footer__copyright-col">
            <p className="copyright">
              &copy; {year} 
              Designed and Developed By{" "}
             
            </p>
          </Col>
        </Row>
      </Container>
    </footer>
  );
};

export default Footer;
