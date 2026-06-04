import React from "react";
import { Container, Row, Col, Button } from "reactstrap";
import { Link } from "react-router-dom";
import "../styles/LandingPage.css";

import heroImg from "../assets/images/pexels-david-bartus-586687.jpg";
import heroVideo from "../assets/images/hero-videos.mp4";
import worldImg from "../assets/images/world.png";
import Footer from "../Components/Footer/Footer";


const featureList = [
  {
    title: "AI Trip Planning",
    text: "Generate personalized itineraries based on your travel dates, budget, group size, and interests.",
  },
  {
    title: "Activity Discovery",
    text: "Explore popular South Island activities and attractions in one place without endless searching.",
  },
  {
    title: "Budget-Friendly Suggestions",
    text: "Get practical travel plans that better match your budget and trip preferences.",
  },
  {
    title: "Guide Matching",
    text: "Connect with local guides and send invitations based on your travel needs.",
  },
  {
    title: "Trip History",
    text: "View your previous itinerary requests and revisit your travel planning history anytime.",
  },
  {
    title: "Easy Customization",
    text: "Adjust your preferences and build a trip that feels more realistic and flexible.",
  },
];

const steps = [
  {
    number: "01",
    title: "Enter your trip details",
    text: "Tell ZenithNode your dates, budget, travel mode, region, and the type of experience you want.",
  },
  {
    number: "02",
    title: "Get AI itinerary suggestions",
    text: "Our system helps generate a smarter South Island travel plan in seconds.",
  },
  {
    number: "03",
    title: "Manage and refine your trip",
    text: "Review your plan, save history, and invite local guides if needed.",
  },
];

const featuredTrips = [
  {
    title: "Milford Sound Escape",
    region: "Fiordland",
    tag: "Nature",
    desc: "A classic South Island experience with stunning scenery and unforgettable landscapes.",
    image: "https://www.fiordland.org.nz/assets/APPROVED/Fiordland-Southland-New-Zealand-Credit-Graham-Dainty-2__FocusFillWzEyMDAsNjMwLCJ5Iiw4NF0.jpg",
  },
  {
    title: "Queenstown Adventure",
    region: "Queenstown",
    tag: "Adventure",
    desc: "Perfect for travelers looking for action, excitement, and iconic New Zealand views.",
    image:  "https://hampshireholidayparks.co.nz/wp-content/uploads/sites/4/2022/12/AdobeStock_238212130-1.jpg",
  },
  {
    title: "Lake Tekapo Stargazing",
    region: "Canterbury",
    tag: "Relax",
    desc: "A calm and memorable stop for scenic views, lake walks, and a clear night sky.",
    image: "data:image/jpeg;base64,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",
  },
];

const reviews = [
  {
    name: "Emily",
    text: "ZenithNode made our South Island planning much easier. It gave us a clear starting point and saved a lot of time.",
  },
  {
    name: "Jason",
    text: "The itinerary idea felt practical instead of random. I liked that it considered travel style and budget together.",
  },
  {
    name: "Sophia",
    text: "The guide invitation feature is a nice touch. It feels more complete than a normal travel planning site.",
  },
];

const faqs = [
  {
    question: "What is ZenithNode?",
    answer:
      "ZenithNode is an AI-powered travel planning platform designed to help users build smarter New Zealand itineraries.",
  },
  {
    question: "Do I need to sign in first?",
    answer:
      "You can explore the introduction page first. To use the planning features and save trip history, sign in is recommended.",
  },
  {
    question: "Can I customize the itinerary later?",
    answer:
      "Yes. The planner page is designed for users to review and refine generated travel ideas.",
  },
  {
    question: "Does it support local guides?",
    answer:
      "Yes. Users can invite guides and manage guide-related travel tasks inside the platform.",
  },
];

const LandingPage = () => {
 const storedUser = JSON.parse(localStorage.getItem("user") || "null");
const accounts = JSON.parse(localStorage.getItem("travel_accounts") || "{}");
const activeRole = localStorage.getItem("travel_active_role");

const isLoggedIn = Boolean(
  storedUser?.token ||
  storedUser?.accessToken ||
  accounts?.[activeRole]?.token
);
  return (
    <div className="landing-page">
      {/* Navbar */}
      <header className="landing-header">
        <Container>
          <div className="landing-nav">
            <div className="landing-logo">
              <img src={worldImg} alt="logo" />
              <span>ZenithNode</span>
            </div>

            <nav className="landing-nav-links">
              <a href="#features">Features</a>
              <a href="#how-it-works">How it works</a>
              <a href="#reviews">Reviews</a>
              <a href="#faq">FAQ</a>
            </nav>

            <div className="landing-nav-actions">
  {isLoggedIn ? (
    <Link to="/">
      <Button className="landing-primary-btn">
        Enter App
      </Button>
    </Link>
  ) : (
    <>
      <Link to="/login" className="landing-signin">
        Sign in
      </Link>

      <Link to="/register">
        <Button className="landing-primary-btn">
          Get Started
        </Button>
      </Link>
    </>
  )}
</div>
          </div>
        </Container>
      </header>

      {/* Hero */}
      <section
        className="landing-hero"
        style={{ backgroundImage: `url(${heroImg})` }}
      >
        <div className="landing-hero-overlay">
          <Container>
            <Row className="justify-content-center">
              <Col lg="9">
                <div className="landing-hero-content">
                  <div className="landing-badge">AI Travel Planning</div>

                  <h1>
                    Plan your New Zealand trip
                    <br />
                    with AI
                  </h1>

                  <p>
                    Tell ZenithNode your travel dates, budget, group size, and
                    interests. We’ll help generate a smarter South Island
                    itinerary for you.
                  </p>

                  <div className="landing-hero-buttons">
                    <Link to="/">
                      <Button className="landing-primary-btn">
                        Start Planning
                      </Button>
                    </Link>

                    <a href="#demo">
                      <Button className="landing-secondary-btn">
                        Watch Demo
                      </Button>
                    </a>
                  </div>
                </div>
              </Col>
            </Row>
          </Container>
        </div>
      </section>

      {/* Demo */}
      <section className="landing-section" id="demo">
        <Container>
          <Row className="align-items-center g-4">
            <Col lg="6">
              <div className="section-heading">
                <span className="section-label">Product Demo</span>
                <h2>See how ZenithNode works</h2>
                <p>
                  From entering travel details to viewing AI-generated itinerary
                  ideas, ZenithNode helps users move from inspiration to
                  practical planning more efficiently.
                </p>
              </div>
            </Col>

            <Col lg="6">
              <div className="demo-card">
                <video controls className="demo-video">
                  <source src={heroVideo} type="video/mp4" />
                  Your browser does not support the video tag.
                </video>
              </div>
            </Col>
          </Row>
        </Container>
      </section>

      {/* Features */}
      <section className="landing-section landing-section-soft" id="features">
        <Container>
          <div className="section-heading text-center">
            <span className="section-label">Features</span>
            <h2>Everything you need to plan better</h2>
            <p>
              A travel planning experience that combines itinerary generation,
              activity discovery, and guide coordination.
            </p>
          </div>

          <Row className="g-4 mt-2">
            {featureList.map((item, index) => (
              <Col lg="4" md="6" key={index}>
                <div className="feature-card">
                  <div className="feature-icon">{index + 1}</div>
                  <h4>{item.title}</h4>
                  <p>{item.text}</p>
                </div>
              </Col>
            ))}
          </Row>
        </Container>
      </section>

      {/* How it works */}
      <section className="landing-section" id="how-it-works">
        <Container>
          <div className="section-heading text-center">
            <span className="section-label">How It Works</span>
            <h2>From idea to itinerary in three steps</h2>
          </div>

          <Row className="g-4 mt-2">
            {steps.map((step, index) => (
              <Col lg="4" key={index}>
                <div className="step-card">
                  <span className="step-number">{step.number}</span>
                  <h4>{step.title}</h4>
                  <p>{step.text}</p>
                </div>
              </Col>
            ))}
          </Row>
        </Container>
      </section>

      {/* Featured trips */}
      <section className="landing-section landing-section-soft">
        <Container>
          <div className="section-heading text-center">
            <span className="section-label">Popular Ideas</span>
            <h2>Featured South Island experiences</h2>
          </div>

          <Row className="g-4 mt-2">
            {featuredTrips.map((trip, index) => (
              <Col lg="4" key={index}>
                <div className="trip-card">
                  <div className="trip-card-image">
  <img src={trip.image} alt={trip.title} />
</div>
                  <div className="trip-card-body">
                    <span className="trip-tag">{trip.tag}</span>
                    <h4>{trip.title}</h4>
                    <h6>{trip.region}</h6>
                    <p>{trip.desc}</p>
                  </div>
                </div>
              </Col>
            ))}
          </Row>
        </Container>
      </section>

      {/* AI preview */}
      <section className="landing-section">
        <Container>
                    <div className="section-heading text-center">
            <span className="section-label">AI Preview</span>
            <h2>A smarter way to build your itinerary</h2>
          </div>
          <Row className="align-items-center g-4">
            <Col lg="5">
              <div className="preview-input-card">
                <h4>Example trip input</h4>
                <ul>
                  <li>5 days</li>
                  <li>2 travelers</li>
                  <li>Budget: NZD 2000</li>
                  <li>Travel mode: Self-drive</li>
                  <li>Region: South Island</li>
                  <li>Interests: Nature, food, scenic stops</li>
                </ul>
              </div>
            </Col>

            <Col lg="7">
              <div className="preview-input-card">
                <h4>
                  ZenithNode can help turn travel preferences into a more
                  structured route idea:
                </h4>

                <div className="preview-days">
                  <div className="preview-day">
                    <strong>Day 1</strong>
                    <span>Christchurch arrival and city walk</span>
                  </div>
                  <div className="preview-day">
                    <strong>Day 2</strong>
                    <span>Lake Tekapo scenic stop and overnight stay</span>
                  </div>
                  <div className="preview-day">
                    <strong>Day 3</strong>
                    <span>Queenstown adventure and local food</span>
                  </div>
                  <div className="preview-day">
                    <strong>Day 4</strong>
                    <span>Milford Sound day trip</span>
                  </div>
                  <div className="preview-day">
                    <strong>Day 5</strong>
                    <span>Wanaka stop before departure</span>
                  </div>
                </div>
              </div>
            </Col>
          </Row>
        </Container>
      </section>

      {/* Reviews */}
      <section className="landing-section landing-section-soft" id="reviews">
        <Container>
          <div className="section-heading text-center">
            <span className="section-label">Reviews</span>
            <h2>What users say</h2>
          </div>

          <Row className="g-4 mt-2">
            {reviews.map((review, index) => (
              <Col lg="4" key={index}>
                <div className="review-card">
                  <div className="review-stars">★★★★★</div>
                  <p>"{review.text}"</p>
                  <h6>- {review.name}</h6>
                </div>
              </Col>
            ))}
          </Row>
        </Container>
      </section>

      {/* FAQ */}
      <section className="landing-section" id="faq">
        <Container>
          <div className="section-heading text-center">
            <span className="section-label">FAQ</span>
            <h2>Frequently asked questions</h2>
          </div>

          <div className="faq-list">
            {faqs.map((item, index) => (
              <div className="faq-item" key={index}>
                <h5>{item.question}</h5>
                <p>{item.answer}</p>
              </div>
            ))}
          </div>
        </Container>
      </section>

      {/* CTA */}
      <section className="landing-cta">
        <Container>
          <div className="landing-cta-box">
            <span className="section-label">Ready to start?</span>
            <h2>Build your next New Zealand trip with ZenithNode</h2>
            <p>
              Explore a more efficient and personalized way to plan your South
              Island journey.
            </p>
            <div className="landing-hero-buttons justify-content-center">
  {isLoggedIn ? (
    <Link to="/">
      <Button className="landing-primary-btn">Enter App</Button>
    </Link>
  ) : (
    <>
      <Link to="/login">
        <Button className="landing-primary-btn">Login</Button>
      </Link>

      <Link to="/register">
        <Button className="landing-secondary-btn">Get Started</Button>
      </Link>
    </>
  )}
</div>
          </div>
        </Container>
      </section>

      <Footer />
    </div>
  );
};

export default LandingPage;