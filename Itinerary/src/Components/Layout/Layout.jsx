import React from 'react'
import Header from '../Header/Header'
import Router from '../../Router/Routers'
import Footer from '../Footer/Footer'

const Layout = () => {
  return (
    <div className="app-shell">
      <Header />
      <main className="app-shell__main">
        <Router />
      </main>
      <Footer />
    </div>
  );
};

export default Layout