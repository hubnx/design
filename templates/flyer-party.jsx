<Frame name="Block party" w={816} h={1056} flex="col" gap={28} pb={44} bg="#FF5B2E">
  <Frame name="Bunting?" w="fill" h="hug" flex="row">
    {['#1D1233', '#FFF3DC', '#0B6E69', '#1D1233', '#FFF3DC', '#0B6E69', '#1D1233', '#FFF3DC'].map(color => <Vector name="Pennant" w={102} h={92} bg={color} d="M0 0H102L51 92Z" />)}
  </Frame>
  <Frame name="Invitation ⇄" w="fill" h="fill" flex="col" px={48} gap={28}>
    <Frame name="Headline block" w="fill" h="fill" flex="col" justify="center" items="center" gap={8}>
      <Text name="Kicker?" w="fill" textAlign="center" size={46} font="Caveat" weight={700} color="#1D1233">The whole street is invited</Text>
      <Text name="Event" w="fill" textAlign="center" size={204} font="Bebas Neue" lineHeight="90%" color="#1D1233">BLOCK PARTY</Text>
      <Text name="Activities?" w="fill" textAlign="center" size={26} font="DM Sans" weight={700} color="#1D1233">Grill · Music · Lawn games · Face painting</Text>
    </Frame>
    <Frame name="Details" w="fill" h="hug" flex="col" p={32} gap={10} rounded={28} bg="#FFF3DC" items="center">
      <Text name="Date" w="fill" textAlign="center" size={42} font="Poppins" weight={800} color="#1D1233">Saturday, July 17</Text>
      <Text name="Time" w="fill" textAlign="center" size={28} font="DM Sans" weight={700} color="#0B6E69">4 pm till the lights go out</Text>
      <Text name="Place" w="fill" textAlign="center" size={26} font="DM Sans" weight={500} color="#1D1233">Alder Street, between 4th and 6th, Portland</Text>
      <Text name="Bring" w="fill" textAlign="center" size={26} font="DM Sans" weight={500} color="#1D1233">Free · Bring a dish and a chair</Text>
    </Frame>
  </Frame>
  <Text name="Contact" w="fill" textAlign="center" size={26} font="DM Sans" weight={700} color="#1D1233">Want to help? Text Dana at (503) 555-0157</Text>
</Frame>
